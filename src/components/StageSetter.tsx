'use client';

import { useEffect } from 'react';
import type { SkyTime } from '@/lib/flights';
import { useView, type Stage } from '@/lib/store';

/** Tells the 3D world which part of the journey a page shows. */
export default function StageSetter({ stage, sky }: { stage: Stage; sky?: SkyTime }) {
  useEffect(() => {
    const v = useView.getState();
    if (sky) v.setSky(sky);
    v.setStage(stage);
    document.documentElement.dataset.stage = stage;
  }, [stage, sky]);
  return null;
}
