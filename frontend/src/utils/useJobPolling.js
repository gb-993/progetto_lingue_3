import { useEffect, useRef } from 'react';
import api from '../api';

const POLL_INTERVAL_MS = 1500;

export default function useJobPolling(statusUrl, handlers) {
    const handlersRef = useRef(handlers);
    useEffect(() => { handlersRef.current = handlers; });

    useEffect(() => {
        if (!statusUrl) return undefined;
        let cancelled = false;
        let done = false;
        let intervalId = null;
        let failuresInARow = 0;
        const isCancelled = () => cancelled;
        const stop = () => {
            done = true;
            clearInterval(intervalId);
        };

        const poll = async () => {
            const { onUpdate, onFinished, onError, onRetry, maxRetries = 0 } = handlersRef.current;
            try {
                const res = await api.get(statusUrl);
                if (cancelled || done) return;
                failuresInARow = 0;
                onUpdate?.(res.data);
                if (res.data.finished) {
                    stop();
                    await onFinished?.(res.data, isCancelled);
                }
            } catch (err) {
                if (cancelled || done) return;
                failuresInARow += 1;
                const serverUnreachable = !err.response || err.response.status >= 500;
                if (serverUnreachable && failuresInARow < maxRetries) {
                    onRetry?.();
                    return;
                }
                stop();
                onError?.(err);
            }
        };

        poll();
        intervalId = setInterval(poll, POLL_INTERVAL_MS);
        return () => {
            cancelled = true;
            stop();
        };
    }, [statusUrl]);
}
