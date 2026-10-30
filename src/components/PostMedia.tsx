import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, radius } from '../theme';
import { Body, Button } from './ui';

// Plays only when tapped, and doesn't loop.
export function VideoClip({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri);
  const { videoTrack } = useEvent(player, 'videoTrackChange', { videoTrack: player.videoTrack });
  const size = videoTrack?.size;
  return (
    <VideoView
      player={player}
      nativeControls
      contentFit="contain"
      style={[styles.video, { aspectRatio: size?.width && size.height ? size.width / size.height : 16 / 9 }]}
    />
  );
}

export const formatSeconds = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

export function VoiceMemo({ uri }: { uri: string }) {
  const player = useAudioPlayer(uri);
  const status = useAudioPlayerStatus(player);

  // Start again from the top next time.
  useEffect(() => {
    if (status.didJustFinish) {
      player.pause();
      player.seekTo(0);
    }
  }, [status.didJustFinish, player]);

  return (
    <View style={styles.memo}>
      <Button
        title={status.playing ? 'Pause' : 'Play voice memo'}
        variant="secondary"
        onPress={async () => {
          if (status.playing) return player.pause();
          // Play even with the ringer switched to silent, as you tapped play.
          await setAudioModeAsync({ playsInSilentMode: true });
          player.play();
        }}
      />
      <Body muted>
        {formatSeconds(status.currentTime)} / {formatSeconds(status.duration)}
      </Body>
    </View>
  );
}

const styles = StyleSheet.create({
  video: { width: '100%', borderRadius: radius / 2, backgroundColor: colors.ink },
  memo: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
