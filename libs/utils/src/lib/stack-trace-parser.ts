import type { StackFrame } from '@FrameForge-api/shared';

export function parseStackTrace(error: Error, limit = 3): StackFrame[] {
    if (!error.stack) {
        return [];
    }

    const lines = error.stack.split('\n');
    const frames: StackFrame[] = [];

    for (let i = 1; i < lines.length && frames.length < limit; i++) {
        const line = lines[i].trim();
        const match = line.match(/at\s+(?:(.+?)\s+\()?(.+?):(\d+):(\d+)\)?/);

        if (match) {
            const [, funcName, filePath, lineNum, colNum] = match;
            const cleanPath = filePath.split(/[/\\]/).slice(-3).join('/');

            if (cleanPath.includes('node_modules')) {
                continue;
            }

            frames.push({
                function: funcName?.trim() || 'anonymous',
                file: cleanPath,
                line: parseInt(lineNum, 10),
                column: parseInt(colNum, 10),
            });
        }
    }

    return frames;
}