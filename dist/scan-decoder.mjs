/* SPDX-License-Identifier: MIT OR Apache-2.0 */
const formats=['ean_13','ean_8','upc_a','upc_e','code_128','code_39','itf','codabar'];

export async function retailDecoder() {
  const NativeDetector=globalThis.BarcodeDetector;
  if (NativeDetector) {
    try {
      const supported=(await NativeDetector.getSupportedFormats()).filter(format=>formats.includes(format));
      if (supported.length) {
        const native=new NativeDetector({formats:supported});
        return {interval:170,detect:async video=>(await native.detect(video)).map(result=>result.rawValue)};
      }
    } catch {
      // Browsers can expose the constructor without a working platform decoder.
    }
  }

  await import('./zxing-counter.mjs');
  const {BarcodeFormat,DecodeHintType,MultiFormatReader,HTMLCanvasElementLuminanceSource,
    BinaryBitmap,HybridBinarizer,NotFoundException,ChecksumException,FormatException}=globalThis.ZXing;
  const reader=new MultiFormatReader();
  reader.setHints(new Map([[DecodeHintType.POSSIBLE_FORMATS,formats.map(format=>BarcodeFormat[format.toUpperCase()])]]));
  const canvas=document.createElement('canvas');
  const context=canvas.getContext('2d',{willReadFrequently:true});
  return {
    interval:250,
    detect(video) {
      if (!video.videoWidth) return [];
      // Decode the central part of the image to reduce CPU use and unintended shelf reads.
      const width=Math.round(video.videoWidth*.85), height=Math.round(video.videoHeight*.60);
      const scale=Math.min(1,720/width);
      canvas.width=Math.round(width*scale);
      canvas.height=Math.round(height*scale);
      context.drawImage(video,(video.videoWidth-width)/2,(video.videoHeight-height)/2,width,height,0,0,canvas.width,canvas.height);
      const image=new BinaryBitmap(new HybridBinarizer(new HTMLCanvasElementLuminanceSource(canvas)));
      try { return [reader.decodeWithState(image).getText()]; }
      catch(error) {
        if (error instanceof NotFoundException||error instanceof ChecksumException||error instanceof FormatException) return [];
        throw error;
      }
    }
  };
}
