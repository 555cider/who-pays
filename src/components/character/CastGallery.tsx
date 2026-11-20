import React from 'react';
import {
  ACCESSORIES,
  AccessoryId,
  CHARACTERS,
  CharacterId,
  MEMBER_COLOR_IDS,
  Mood,
  isAccessoryId,
} from '../../data/roster';
import { CharacterSprite } from './MemberCharacter';

/*
 * Dev-only sheet of the whole cast (open `/?cast`), for judging the sprites side by side at the sizes the app uses.
 * `?cast=mandu,ramen` limits the rows, `&acc=party` puts a prop on everyone, `&props` shows one row per prop.
 */

const MOODS: Mood[] = ['normal', 'happy', 'sweat', 'shock', 'dizzy'];

export const CastGallery: React.FC = () => {
  const q = new URLSearchParams(location.search);
  const only = (q.get('cast') ?? '').split(',').filter(Boolean);
  const accRaw = q.get('acc');
  const acc: AccessoryId = isAccessoryId(accRaw) ? accRaw : 'none';
  const rows = CHARACTERS.filter((c) => only.length === 0 || only.includes(c.id));
  const cell = 'flex flex-col items-center gap-1 text-[10px] text-slate-500';
  if (q.has('props')) {
    return (
      <div className="p-4 bg-amber-50 min-h-screen">
        {rows.map((ch, ri) => (
          <div key={ch.id} className="flex items-end gap-6 py-6 border-b border-amber-200">
            <div className="w-24 shrink-0 font-bold whitespace-nowrap">{ch.name}</div>
            {ACCESSORIES.map((a, i) => (
              <div key={a.id} className={cell}>
                <CharacterSprite
                  character={ch.id as CharacterId}
                  color={MEMBER_COLOR_IDS[(ri + i) % MEMBER_COLOR_IDS.length]}
                  accessory={a.id}
                  crown={a.id === 'party'}
                  className="w-24 h-24"
                />
                {a.name}
              </div>
            ))}
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="p-4 bg-amber-50 min-h-screen">
      {rows.map((ch, ri) => {
        const color = MEMBER_COLOR_IDS[ri % MEMBER_COLOR_IDS.length];
        const id = ch.id as CharacterId;
        return (
          <div key={ch.id} className="flex items-end gap-5 pt-10 pb-3 border-b border-amber-200">
            <div className="w-24 shrink-0 font-bold whitespace-nowrap">
              {ch.emoji} {ch.name}
            </div>
            {MOODS.map((m) => (
              <div key={m} className={cell}>
                <CharacterSprite character={id} color={color} accessory={acc} mood={m} className="w-28 h-28" />
                {m}
              </div>
            ))}
            <div className={cell}>
              <CharacterSprite character={id} color={color} accessory={acc} isRunning className="w-28 h-28" />
              run
            </div>
            <div className={cell}>
              <CharacterSprite
                character={id}
                color={color}
                accessory={acc}
                isRunning
                mood="happy"
                className="w-28 h-28"
              />
              run·happy
            </div>
            <div className={cell}>
              <CharacterSprite
                character={id}
                color={color}
                accessory={acc}
                isRunning
                mood="shock"
                className="w-28 h-28"
              />
              run·shock
            </div>
            <div className={cell}>
              <CharacterSprite
                character={id}
                color={color}
                accessory="party"
                crown
                mood="happy"
                className="w-28 h-28"
              />
              crown
            </div>
            <div className={cell}>
              <div className="flex items-end gap-2">
                <CharacterSprite character={id} color={color} accessory={acc} className="w-14 h-14" />
                <CharacterSprite character={id} color={color} accessory={acc} mood="sweat" className="w-10 h-10" />
                <div
                  className="w-10 h-10 rounded-full border-2 overflow-hidden bg-white flex items-end justify-center"
                  style={{ borderColor: '#3B82F6' }}
                >
                  <CharacterSprite character={id} color={color} accessory={acc} className="w-9 h-9" />
                </div>
              </div>
              small
            </div>
          </div>
        );
      })}
    </div>
  );
};
