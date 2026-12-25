const finishReason = { unified: 'stop', raw: undefined };
const usage = { inputTokens: {}, outputTokens: {} };

function prompts(messages) {
  const system = ['Bạn là trợ lý biên tập phim ngắn. Trả lời bằng tiếng Việt. Chỉ viết và tư vấn, không thực thi thao tác trong dự án.'];
  const exchanges = [];
  for (const message of messages) {
    if (message.role === 'system') {
      // Chế độ hội thoại không cấp các công cụ chỉnh sửa dự án của Mastra.
      continue;
    }
    if (!['user', 'assistant'].includes(message.role)) continue;
    const text = message.content.filter((part) => part.type === 'text').map((part) => part.text).join('');
    if (text) exchanges.push({ role: message.role, text });
  }
  return [JSON.stringify(exchanges), system.join('\n')];
}

export function claudeTextModel(client) {
  return {
    specificationVersion: 'v3',
    provider: 'claude-code',
    modelId: 'claude-code',
    supportedUrls: {},
    async doGenerate({ prompt }) {
      const text = await client.generate(...prompts(prompt));
      return { content: [{ type: 'text', text }], finishReason, usage, warnings: [] };
    },
    async doStream({ prompt }) {
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue({ type: 'stream-start', warnings: [] });
          controller.enqueue({ type: 'text-start', id: 'answer' });
          let streamed = false;
          let cancelled = false;
          this.cancelOutput = () => { cancelled = true; };
          const delta = (text) => {
            if (cancelled) return;
            streamed = true;
            controller.enqueue({ type: 'text-delta', id: 'answer', delta: text });
          };
          client.generate(...prompts(prompt), {}, delta).then((text) => {
            if (cancelled) return;
            if (!streamed) delta(text);
            controller.enqueue({ type: 'text-end', id: 'answer' });
            controller.enqueue({ type: 'finish', finishReason, usage });
            controller.close();
          }).catch((error) => {
            if (cancelled) return;
            controller.enqueue({ type: 'error', error });
            controller.close();
          });
        },
        cancel() {
          this.cancelOutput?.();
        },
      });
      return { stream };
    },
  };
}
