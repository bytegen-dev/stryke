/** One price candle: the start time (seconds since 1970), the highest, lowest and last price in dollars, and the volume when the source gives it. */
export interface Candle {
  t: number;
  h: number;
  l: number;
  c: number;
  v?: number;
}
