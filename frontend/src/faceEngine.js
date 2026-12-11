let loading;
export function loadFaceEngine() {
  if (!loading) loading = (async () => {
    if (!window.faceapi) await new Promise((resolve, reject) => {
      const script = document.createElement('script'); script.src = '/vendor/face-api/dist/face-api.js';
      script.onload = resolve; script.onerror = () => reject(new Error('Face-analysis library could not load. Please reload and retry.'));
      document.head.appendChild(script);
    });
    const faceapi = window.faceapi;
    // CPU inference avoids browser GPU/driver inconsistencies on older devices.
    await faceapi.tf.setBackend('cpu'); await faceapi.tf.ready();
    await Promise.all([faceapi.nets.tinyFaceDetector.loadFromUri('/vendor/face-api/model'), faceapi.nets.faceLandmark68TinyNet.loadFromUri('/vendor/face-api/model'), faceapi.nets.faceRecognitionNet.loadFromUri('/vendor/face-api/model')]);
    return faceapi;
  })().catch(error => { loading = null; throw error; });
  return loading;
}
export async function describeFaces(input) {
  const engine = await loadFaceEngine();
  return engine.detectAllFaces(input, new engine.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.55 })).withFaceLandmarks(true).withFaceDescriptors();
}
