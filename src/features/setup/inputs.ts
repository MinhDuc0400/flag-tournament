/** Shared by the setup steps' plain inputs. */
import { nanoid } from 'nanoid';

export const inputClass =
  'min-h-[46px] min-w-0 rounded-[10px] border border-ink/30 bg-white px-2 text-base aria-[invalid]:border-2 aria-[invalid]:border-[#b22a12]';

export const newId = (): string => nanoid();
/** A jersey number as typed. */
export const digits = (text: string): string => text.replace(/\D/g, '').slice(0, 3);
