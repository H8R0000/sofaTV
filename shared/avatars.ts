// Порядок ячеек в атласе 4 × 2 и номера аватаров в сообщениях комнаты.
export const avatars=['Рыжик','Соня','Плюша','Ириска','Сакура','Персик','Филин','Небо']

export function isAvatar(value:unknown):value is number {
  return typeof value==='number' && Number.isInteger(value) && value>=0 && value<avatars.length
}
