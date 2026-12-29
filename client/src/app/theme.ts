export const themes={snow:'Снежная ночь',classic:'4C',blueberry:'Черника',aurora:'Aurora',lagoon:'Лагуна',mandarin:'Мандарин',sakura:'Сакура'}

export function themeFor(value:string|null) {
  return value && Object.hasOwn(themes,value) ? value : 'snow'
}
