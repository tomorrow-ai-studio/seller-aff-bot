/**
 * Nhiều tác vụ cùng lỗi sẽ tràn màn hình: gộp thông báo trùng thành một (kèm số lần).
 * Mã yêu cầu của nhà cung cấp được bỏ đi vì nó làm mỗi thông báo khác nhau.
 */
export function groupErrors(elMessage) {
  const show = elMessage.error
  elMessage.error = (input, ...rest) => {
    const options = typeof input === 'string' ? { message: input } : { ...input }
    if (typeof options.message === 'string') {
      options.message = options.message.replace(/\s*\(request id:[^)]*\)/gi, '')
    }
    return show({ ...options, grouping: true }, ...rest)
  }
}
