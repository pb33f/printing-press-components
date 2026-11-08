// Copyright 2026 Princess Beef Heavy Industries, LLC / Dave Shanley
// SPDX-License-Identifier: Apache-2.0

/** A layout request the explorer posts to its layout worker. */
export interface LayoutRequest {
    requestId?: number;
    graph?: unknown;
    layoutOptions?: Record<string, string>;
}

/** The answer a layout worker posts back. */
export interface LayoutResponse {
    success: boolean;
    requestId?: number;
    graph?: unknown;
    error?: string;
}

interface Elk {
    layout(graph: unknown, options: {layoutOptions?: Record<string, string>; logging?: boolean; measureExecutionTime?: boolean}): Promise<unknown>;
}

/**
 * InProcessElkWorker runs ELK on the page's own thread, behind the Worker
 * calls the explorer makes. A static site cannot always start a worker (a
 * file:// page cannot), and the graphs Printing Press draws are small. ELK is
 * loaded the first time a layout is asked for.
 */
class InProcessElkWorker {
    onmessage: ((event: MessageEvent<LayoutResponse>) => void) | null = null;
    onerror: ((event: ErrorEvent) => void) | null = null;

    private readonly listeners = new Set<EventListenerOrEventListenerObject>();
    private elk: Promise<Elk> | null = null;
    private terminated = false;

    postMessage(data: LayoutRequest): void {
        queueMicrotask(() => void this.handle(data));
    }

    addEventListener(type: string, listener: EventListenerOrEventListenerObject | null): void {
        if (listener && type === 'message') this.listeners.add(listener);
    }

    removeEventListener(type: string, listener: EventListenerOrEventListenerObject | null): void {
        if (listener && type === 'message') this.listeners.delete(listener);
    }

    terminate(): void {
        this.terminated = true;
        this.listeners.clear();
        this.onmessage = null;
        this.onerror = null;
    }

    private load(): Promise<Elk> {
        this.elk ??= import('elkjs/lib/elk.bundled.js').then((module) => {
            const ELK = module.default as unknown as new () => Elk;
            return new ELK();
        });
        return this.elk;
    }

    private async handle(data: LayoutRequest): Promise<void> {
        if (this.terminated) return;
        const {graph, layoutOptions, requestId} = data;
        if (!graph || !layoutOptions) {
            this.emit({success: false, error: 'Missing graph or layoutOptions', requestId});
            return;
        }
        try {
            const elk = await this.load();
            const result = await elk.layout(graph, {layoutOptions, logging: false, measureExecutionTime: false});
            this.emit({success: true, graph: result, requestId});
        } catch (error) {
            this.emit({success: false, error: error instanceof Error ? error.message : 'Unknown error', requestId});
        }
    }

    private emit(data: LayoutResponse): void {
        if (this.terminated) return;
        const event = new MessageEvent<LayoutResponse>('message', {data});
        this.onmessage?.(event);
        for (const listener of this.listeners) {
            if (typeof listener === 'function') listener(event);
            else listener.handleEvent(event);
        }
    }
}

/** createInProcessElkWorker gives a Worker that runs ELK on the page's thread. */
export function createInProcessElkWorker(): Worker {
    return new InProcessElkWorker() as unknown as Worker;
}
