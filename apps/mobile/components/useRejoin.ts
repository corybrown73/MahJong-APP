/**
 * For the screens that only make sense at a table (lobby, online table): if
 * the app has just been reloaded — a browser refresh, or iOS closing the app
 * in the background — sit back down at the remembered table instead of
 * showing an empty room. With nothing to go back to, go to Play online.
 */

import { useEffect } from 'react';
import { router } from 'expo-router';
import { useRoom } from '../store/room';

export function useRejoin(): void {
  useEffect(() => {
    if (useRoom.getState().transport) return;
    let live = true;
    void useRoom
      .getState()
      .resumeOnline()
      .then((ok) => {
        if (live && !ok) router.replace('/play');
      });
    return () => {
      live = false;
    };
  }, []);
}
