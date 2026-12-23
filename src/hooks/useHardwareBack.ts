import { useEffect, useRef } from 'react';
import { BackHandler } from 'react-native';

/**
 * Runs `onBack` when the Android Back button is pressed. Return `false` to pass the press on.
 * The most recently mounted screen is asked first, so a step inside a page wins over the page.
 */
export function useHardwareBack(onBack: () => boolean | void) {
  const handler = useRef(onBack);

  useEffect(() => {
    handler.current = onBack;
  });

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => handler.current() !== false
    );

    return () => subscription.remove();
  }, []);
}
