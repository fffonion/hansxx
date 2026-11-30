import { Rotor } from './rotor.mjs';

// Rotating draws without replacement, avoiding repeats even at cycle boundaries.
export class Deck {
  constructor(iv) { this.rotor = new Rotor(iv); this.bags = new Map(); }
  draw(key, count) {
    let bag = this.bags.get(key);
    if (!bag) { bag = { ids: [], last: -1 }; this.bags.set(key,bag); }
    const refill = !bag.ids.length;
    if (refill) bag.ids = Array.from({length:count},(_,i)=>i);
    const value = bag.ids.length > 16 ? 16*this.rotor.next(0)+this.rotor.next(0) : this.rotor.next(0);
    let at = value % bag.ids.length;
    if (refill && bag.ids[at] === bag.last && count > 1) at = (at+1) % count;
    return bag.last = bag.ids.splice(at,1)[0];
  }
}
