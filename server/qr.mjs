let qrLibPromise = null;

async function getQrLib() {
  if (!qrLibPromise) {
    qrLibPromise = import('qrcode').then((mod) => mod.default || mod).catch(() => null);
  }
  return qrLibPromise;
}

/**
 * Creates a QR PNG generator function.
 * @param {{ qrLib?: { toBuffer: Function } | null }} [options]
 */
export function createQrGenerator(options = {}) {
  const hasOverride = Object.prototype.hasOwnProperty.call(options, 'qrLib');

  /**
   * @param {string} text
   * @returns {Promise<Buffer>}
   */
  return async function generateQrPng(text) {
    const lib = hasOverride ? options.qrLib : await getQrLib();
    if (!lib || typeof lib.toBuffer !== 'function') {
      const err = new Error('二维码生成模块暂不可用，请使用短码与网址入场');
      err.status = 503;
      err.code = 'QR_UNAVAILABLE';
      throw err;
    }
    try {
      const buf = await lib.toBuffer(String(text), {
        type: 'png',
        width: 360,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: {
          dark: '#090d14',
          light: '#f3efe7',
        },
      });
      return Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
    } catch {
      const err = new Error('二维码生成失败，请改用房间短码加入');
      err.status = 503;
      err.code = 'QR_UNAVAILABLE';
      throw err;
    }
  };
}
