export const themes={classic:'4C',blueberry:'Черника',lagoon:'Лагуна',mandarin:'Мандарин',sakura:'Сакура'}

export function themeFor(value:string|null) {
  return value && Object.hasOwn(themes,value) ? value : 'blueberry'
}
