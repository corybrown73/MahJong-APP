/**
 * The palette for the table itself. At a private table it wears the host's
 * felt and finish — it is their table, and the server has checked they own
 * them — while everything else stays yours (your tiles, your buttons). At an
 * open table, or before the view arrives, it is simply your own palette.
 */

import { useMemo } from 'react';
import type { RoomView } from '@bahay/room';
import { usePalette } from './ui';
import { useSettings } from '../store/settings';
import { feltById, finishById } from '../theme/tableLooks';
import { colors, type Palette } from '../theme/tokens';

export function useTablePalette(view: RoomView | null): Palette {
  const palette = usePalette();
  const highContrast = useSettings((s) => s.highContrast);
  const felt = view?.tableLook?.felt;
  const finish = view?.tableLook?.finish;
  return useMemo(() => {
    if (!felt || !finish || highContrast) return palette;
    const hostFelt = feltById(felt).colors;
    const hostFinish = finishById(finish).colors;
    // Every felt and finish key is set from the host's look, falling back to
    // the plain table, so your own felt never shows through.
    return {
      ...palette,
      feltDeep: hostFelt.feltDeep ?? colors.feltDeep,
      felt: hostFelt.felt ?? colors.felt,
      feltLight: hostFelt.feltLight ?? colors.feltLight,
      narra: hostFinish.narra ?? colors.narra,
      narraLight: hostFinish.narraLight ?? colors.narraLight,
      narraDark: hostFinish.narraDark ?? colors.narraDark,
    };
  }, [palette, felt, finish, highContrast]);
}
