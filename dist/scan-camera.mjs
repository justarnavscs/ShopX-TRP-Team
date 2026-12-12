/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {scannerPresence} from './counter.mjs';
import {retailDecoder} from './scan-decoder.mjs';

export function scanCamera(video, {onCode,onStatus,onTorch}) {
  let stream, timer, stopped=false;
  const presence = scannerPresence();
  function stop() {
    stopped=true;
    clearTimeout(timer);
    for (const track of stream?.getTracks()??[]) track.stop();
    video.srcObject=null;
    video.hidden=true;
    onTorch(false);
  }
  async function start() {
    if (!navigator.mediaDevices?.getUserMedia) {
      onStatus('Camera barcode scanning is unavailable in this browser. Type the code or use a handheld scanner.');
      return;
    }
    onStatus('Waiting for camera permission…');
    try {
      const incoming=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'}}});
      if (stopped) {
        for (const track of incoming.getTracks()) track.stop();
        return;
      }
      stream=incoming;
      const track=stream.getVideoTracks()[0];
      track.addEventListener('ended',()=>{
        if (stopped) return;
        stop();
        onStatus('The camera stopped. You can restart it or enter a code below.');
      });
      video.srcObject=stream;
      video.hidden=false;
      await video.play();
      if (stopped) return;
      const detector=await retailDecoder();
      if (stopped) return;
      onTorch(!!track.getCapabilities?.().torch);
      onStatus('Point at a barcode. Move it away before scanning that code again.');
      async function sample() {
        if (stopped) return;
        try {
          const found=await detector.detect(video);
          if (stopped) return;
          const candidates=found.length>1?[]:presence(found);
          // A single barcode in the viewfinder is safest at checkout.
          if (found.length===1 && candidates.length===1) onCode(candidates[0]);
          if (found.length>1) onStatus('Show a single barcode at a time.');
          timer=setTimeout(sample,detector.interval);
        } catch {
          if (stopped) return;
          stop();
          onStatus('Unable to read the camera. You can restart it or enter a code below.');
        }
      }
      await sample();
    } catch (error) {
      if (stopped) return;
      stop();
      onStatus(error.name==='NotAllowedError'?'Camera permission was denied. Enter a code below.':
        'Unable to start the camera. Enter a code below.');
    }
  }
  async function torch(on) {
    await stream?.getVideoTracks()[0]?.applyConstraints({advanced:[{torch:on}]});
  }
  return {start,stop,torch};
}
