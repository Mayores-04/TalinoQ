import NetInfo from '@react-native-community/netinfo';

export function subscribeToNetworkStatus(callback: (online: boolean) => void) {
  // isConnected is null until the first check finishes; do not report that as offline.
  return NetInfo.addEventListener((state) => callback(state.isConnected !== false));
}

export async function isOnline() {
  return (await NetInfo.fetch()).isConnected !== false;
}
