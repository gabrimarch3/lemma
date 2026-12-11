// Una composizione per lingua e capitolo: "it-prima", "en-arrivo", ...
import React from 'react';
import { Composition } from 'remotion';
import { LANGS } from './data/example.ts';
import { CHAPTERS } from './data/script.ts';
import { chapterTiming, GuideVideo, LEAD, TAIL } from './Video.tsx';

export const FPS = 30;

export const Root: React.FC = () => (
  <>
    {LANGS.flatMap((lang) =>
      CHAPTERS.map((c) => (
        <Composition
          key={`${lang}-${c.id}`}
          id={`${lang}-${c.id}`}
          component={GuideVideo}
          width={1920}
          height={1080}
          fps={FPS}
          durationInFrames={Math.ceil((LEAD + chapterTiming(lang, c.id).duration + TAIL) * FPS)}
          defaultProps={{ lang, chapter: c.id }}
        />
      )),
    )}
  </>
);
