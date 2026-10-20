import * as Linking from 'expo-linking';

// The link that opens the app on "send a request to this username".
// Works in Expo Go too, where the scheme is exp:// instead of atproject://.
export function addMeLink(username: string) {
  return Linking.createURL(`add/${username}`);
}
