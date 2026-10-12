/** Recording formats in order of preference: Chrome and Firefox record Opus, Safari AAC in MP4. */
export const RECORDING_TYPES = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'];
export const COUNTDOWN = 3;
/** A recording started this close to the end starts from the beginning instead. */
const NEAR_END = 0.5;

export function pickRecordingType(isSupported: (type: string) => boolean): string {
  return RECORDING_TYPES.find((type) => isSupported(type)) ?? '';
}

export function recordingStart(time: number, duration: number): number {
  return time >= duration - NEAR_END ? 0 : time;
}

/** The microphone, for a voiceover: optional noise suppression, no echo cancellation or automatic gain. */
export function openMicrophone(noiseSuppression: boolean): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({ audio: { noiseSuppression, echoCancellation: false, autoGainControl: false } });
}

export interface Recording {
  /** Stops and gives the recorded file. */
  stop(): Promise<Blob>;
}

export function startRecording(stream: MediaStream): Recording {
  const type = pickRecordingType((t) => MediaRecorder.isTypeSupported(t));
  const recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size) chunks.push(event.data);
  };
  recorder.start();
  return {
    stop: () =>
      new Promise((resolve) => {
        const finish = () => {
          stream.getTracks().forEach((track) => track.stop());
          resolve(new Blob(chunks, { type: recorder.mimeType || type || 'audio/webm' }));
        };
        // A recorder the browser already stopped (for example a lost microphone) never fires onstop again.
        if (recorder.state === 'inactive') {
          finish();
          return;
        }
        recorder.onstop = finish;
        recorder.stop();
      }),
  };
}
