import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import { useState } from 'react';
import { View } from 'react-native';
import { maxVoiceMemoSeconds } from '../lib/posts';
import { formatSeconds, VoiceMemo } from './PostMedia';
import { Body, Button, ErrorText } from './ui';

// Mono AAC at 64 kbps: about 2.4 MB for the longest memo.
const options = { ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, bitRate: 64000 };

// Records one voice memo. uri is the finished recording, if any.
export function VoiceRecorder({ uri, onChange }: { uri: string | null; onChange: (uri: string | null) => void }) {
  // Back to the speaker for playback.
  function finish(url: string) {
    setAudioModeAsync({ allowsRecording: false });
    onChange(url);
  }

  // Also fires when the recording hits the time limit.
  const recorder = useAudioRecorder(options, (status) => {
    if (status.isFinished && status.url) finish(status.url);
  });
  const state = useAudioRecorderState(recorder);
  const [error, setError] = useState('');

  async function start() {
    setError('');
    if (!(await requestRecordingPermissionsAsync()).granted) {
      setError('To record a voice memo, allow microphone access in Settings.');
      return;
    }
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    recorder.record({ forDuration: maxVoiceMemoSeconds });
  }

  async function stop() {
    await recorder.stop();
    if (recorder.uri) finish(recorder.uri);
  }

  if (state.isRecording) {
    return (
      <View style={{ gap: 8 }}>
        <Body>
          Recording… {formatSeconds(state.durationMillis / 1000)} of {formatSeconds(maxVoiceMemoSeconds)}
        </Body>
        <Button title="Stop" onPress={stop} />
      </View>
    );
  }
  return (
    <View style={{ gap: 8 }}>
      {uri && <VoiceMemo key={uri} uri={uri} />}
      <Button title={uri ? 'Record again' : 'Record a voice memo'} variant="secondary" onPress={start} />
      {uri && <Button title="Remove voice memo" variant="secondary" onPress={() => onChange(null)} />}
      <ErrorText>{error}</ErrorText>
    </View>
  );
}
