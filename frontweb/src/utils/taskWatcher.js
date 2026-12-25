/**
 * Bộ thăm dò tác vụ bất đồng bộ của ngăn trợ lý (tách từ components/AgentDrawer.vue để node --test kiểm thử trực tiếp).
 *
 * Sửa #79: bản cũ chỉ xoá timer khi tác vụ completed/failed, còn request lỗi, trả rỗng,
 * hay tác vụ cứ processing thì thăm dò vô hạn mỗi 3 giây. Ở đây giữ nhịp thăm dò và
 * ngữ nghĩa “có trạng thái cuối là trả ngay”, nhưng thêm giới hạn tổng: hết hạn mà chưa có trạng thái cuối thì dừng thăm dò và gọi lại
 * status: 'timeout', để bên gọi quyết định cách báo cho người dùng.
 */

export const TASK_WATCH_INTERVAL_MS = 3000

// Giới hạn thăm dò tổng. Tạo ảnh phân cảnh/nhân vật/bối cảnh (gồm hàng loạt) thường xong trong vài phút; khi khởi động lại backend sẽ đánh dấu các tác vụ
// pending/processing còn sót thành failed (taskService.failOrphanedAsyncTasksOnStartup),
// nhưng lời gọi AI kẹt trong tiến trình hoặc bản ghi tác vụ bị dọn sẽ không tới trạng thái cuối. Quá hạn thì ngừng truy vấn,
// tránh việc ngăn mở làm backend cục bộ bị gọi vô hạn mỗi 3 giây.
export const TASK_WATCH_MAX_DURATION_MS = 15 * 60 * 1000

export function createTaskWatcher({
  getTask,
  intervalMs = TASK_WATCH_INTERVAL_MS,
  maxDurationMs = TASK_WATCH_MAX_DURATION_MS,
  now = () => Date.now(),
  setInterval: setTimer = (fn, ms) => setInterval(fn, ms),
  clearInterval: clearTimer = (timer) => clearInterval(timer),
} = {}) {
  const timers = new Set()

  function stop(timer) {
    clearTimer(timer)
    timers.delete(timer)
  }

  /**
   * Bắt đầu theo dõi một tác vụ. getTask(taskId) trả phản hồi API (tương thích { data } bọc ngoài và đối tượng tác vụ trần);
   * có trạng thái cuối hoặc quá giới hạn thì gọi onTerminal một lần({ status, task }) và tự dừng thăm dò.
   */
  function watch(taskId, onTerminal) {
    const startedAt = now()
    const timer = setTimer(async () => {
      let data = null
      try {
        const task = await getTask(taskId)
        data = task?.data ?? task
      } catch (_) {
        /* Lỗi nhất thời thì vòng sau truy vấn lại, giới hạn tổng làm dự phòng */
      }
      if (data && (data.status === 'completed' || data.status === 'failed')) {
        stop(timer)
        onTerminal({ status: data.status, task: data })
        return
      }
      if (now() - startedAt >= maxDurationMs) {
        stop(timer)
        onTerminal({ status: 'timeout' })
      }
    }, intervalMs)
    timers.add(timer)
    return timer
  }

  /** Xoá mọi theo dõi chưa kết thúc (gọi khi gỡ component). */
  function stopAll() {
    for (const timer of timers) clearTimer(timer)
    timers.clear()
  }

  return { watch, stopAll, size: () => timers.size }
}
