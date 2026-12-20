import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.mjs';
import { createHttpServer } from './http.mjs';
import { createQrGenerator } from './qr.mjs';
import { createGame } from './game/index.mjs';
import { createOpponents } from './opponents/index.mjs';

/**
 * Creates a complete Human CAPTCHA application instance (injectable for tests).
 * @param {{
 *   env?: Record<string, string | undefined>,
 *   loadEnvFile?: boolean,
 *   now?: () => number,
 *   random?: () => number,
 *   fetchImpl?: typeof fetch,
 *   origin?: string,
 *   qrLib?: { toBuffer: Function } | null,
 *   rateLimit?: { max?: number, createMax?: number, joinMax?: number, windowMs?: number },
 *   tickIntervalMs?: number,
 * }} [options]
 */
export function createApp(options = {}) {
  const config = loadConfig(options.env ?? process.env, {
    loadFile: options.loadEnvFile ?? true,
  });

  const now = options.now ?? (() => Date.now());
  const random = options.random ?? (() => Math.random());
  const opponents = createOpponents({
    env: config.env,
    fetchImpl: options.fetchImpl,
  });

  const origin = (options.origin ?? config.publicOrigin).replace(/\/+$/, '');
  const configuredPlayerUrl = options.publicPlayerUrl !== undefined
    ? String(options.publicPlayerUrl || '').trim()
    : config.publicPlayerUrl;
  const game = createGame({
    now,
    random,
    opponents,
    origin: configuredPlayerUrl || origin,
  });

  const qrGenerator = createQrGenerator(
    options.qrLib !== undefined ? { qrLib: options.qrLib } : {},
  );

  const { server, handler } = createHttpServer({
    game,
    opponents,
    qrGenerator,
    publicDir: config.publicDir,
    rateLimit: options.rateLimit,
    now,
    joinUrlConfig: {
      publicPlayerUrl: configuredPlayerUrl,
      publicShareCode: config.publicShareCode,
      publicShareId: config.publicShareId,
      isWorkbuddyCloud: config.isWorkbuddyCloud,
      explicitOrigin: origin,
      originSource: options.origin !== undefined ? 'env' : config.originSource,
    },
  });

  const tickMs = options.tickIntervalMs ?? 250;
  let timer = null;
  if (tickMs > 0) {
    timer = setInterval(() => {
      try {
        game.tick();
      } catch {
        // Keep server resilient even if tick throws unexpectedly.
      }
    }, tickMs);
    timer.unref();
  }

  async function close() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    if (server.listening) {
      await new Promise((resolve) => server.close(resolve));
    }
  }

  return {
    config: { ...config, publicOrigin: origin },
    opponents,
    game,
    server,
    handler,
    close,
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const app = createApp();
  app.server.listen(app.config.port, app.config.host, () => {
    const addr = app.server.address();
    const listenPort = typeof addr === 'object' && addr ? addr.port : app.config.port;
    const modeLabel = app.opponents.mode === 'live'
      ? '在线模型模式 (live · 超时自动降级预设)'
      : '预设对手演示模式 (preset · 零外网依赖)';

    console.log('');
    console.log('====================================================');
    console.log('  人类验证码 Human CAPTCHA 服务已启动');
    console.log('====================================================');
    console.log(`  大屏主持页 : http://127.0.0.1:${listenPort}/host`);
    console.log(`  玩家手机页 : ${app.config.publicPlayerUrl || `${app.config.publicOrigin}/play`}`);
    console.log(`  二维码入口 : ${app.config.publicPlayerUrl || app.config.publicOrigin} (${app.config.originSource})`);
    console.log(`  对手模式   : ${modeLabel}`);
    console.log(`  题库数量   : ${app.opponents.bank.length} 题`);
    if (app.config.originSource === 'loopback-fallback') {
      console.log('  [提示] 未设置 PUBLIC_ORIGIN，且未探测到局域网 IP；路演前请设置 PUBLIC_ORIGIN=http://<局域网IP>:3000');
    } else if (app.config.originSource === 'lan-auto') {
      console.log('  [提示] 已自动采用局域网地址生成二维码；如需指定请设置环境变量 PUBLIC_ORIGIN');
    }
    console.log('====================================================');
    console.log('');
  });

  const shutdown = async () => {
    await app.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
