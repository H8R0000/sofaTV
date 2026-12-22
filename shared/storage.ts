export const GiB=1024**3
export function canFit(free:number,bytes:number) {
  return free-bytes>=20*GiB
}
