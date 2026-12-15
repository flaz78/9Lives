const standard = ['low', 'medium', 'high'];
const extended = ['none', ...standard, 'xhigh'];
const original = ['minimal', ...standard];

export const reasoningOptions: Record<string, string[]> = {
    'gemini-flash-latest': standard,
    'gemini-pro-latest': ['low', 'high'],
    'gemini-2.5-flash': ['none', ...standard],
    'gemini-2.5-flash-lite': ['none', ...standard],
    'gemini-2.5-pro': standard,
    'qwen4-35b-a3b-balanced': ['none', 'low', 'high', 'xhigh'],
    'gpt-5.4': extended,
    'gpt-5.4-mini': extended,
    'gpt-5.4-nano': extended,
    'gpt-5.2': extended,
    'gpt-5-mini': original,
    'gpt-5-nano': original,
    'openai/gpt-oss-20b': standard,
    'openai/gpt-oss-120b': standard,
};

export function reasoningParams(model: string, effort: unknown): Record<string, string> {
    model = (model ?? '').trim().replace(/^models\//, '').replace(/^openai\/(?=gpt-5)/, '').replace(/-\d{4}-\d{2}-\d{2}$/, '');
    if (typeof effort !== 'string' || !Object.hasOwn(reasoningOptions, model)
        || !reasoningOptions[model].includes(effort)) return {};
    return { reasoning_effort: effort };
}
