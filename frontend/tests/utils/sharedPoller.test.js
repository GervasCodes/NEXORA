import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { getSharedPoller, _resetSharedPollers } from "../../src/utils/sharedPoller";

const setVisibility = (state) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
    document.dispatchEvent(new Event("visibilitychange"));
};

describe("sharedPoller", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        _resetSharedPollers();
        setVisibility("visible");
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    const make = (fetcher, intervalMs = 45000) => getSharedPoller({ key: "k1", fetcher, intervalMs });

    it("makes ONE request for several subscribers (the two header bells)", async () => {
        const fetcher = vi.fn().mockResolvedValue(3);
        const poller = make(fetcher);
        const a = vi.fn();
        const b = vi.fn();
        poller.subscribe(a);
        poller.subscribe(b);
        await vi.advanceTimersByTimeAsync(0);
        expect(fetcher).toHaveBeenCalledTimes(1);
        expect(a).toHaveBeenLastCalledWith(3);
        expect(b).toHaveBeenLastCalledWith(3);
    });

    it("gives a late subscriber the last value without another request", async () => {
        const fetcher = vi.fn().mockResolvedValue(5);
        const poller = make(fetcher);
        poller.subscribe(() => {});
        await vi.advanceTimersByTimeAsync(0);
        const late = vi.fn();
        poller.subscribe(late);
        expect(late).toHaveBeenCalledWith(5);
        expect(fetcher).toHaveBeenCalledTimes(1);
    });

    it("polls on the interval while visible", async () => {
        const fetcher = vi.fn().mockResolvedValue(1);
        make(fetcher).subscribe(() => {});
        await vi.advanceTimersByTimeAsync(0);
        await vi.advanceTimersByTimeAsync(45000);
        await vi.advanceTimersByTimeAsync(45000);
        expect(fetcher).toHaveBeenCalledTimes(3);
    });

    it("makes no requests while the tab is hidden, and refreshes when it returns", async () => {
        const fetcher = vi.fn().mockResolvedValue(1);
        make(fetcher).subscribe(() => {});
        await vi.advanceTimersByTimeAsync(0);
        setVisibility("hidden");
        await vi.advanceTimersByTimeAsync(5 * 45000);
        expect(fetcher).toHaveBeenCalledTimes(1);
        setVisibility("visible");
        await vi.advanceTimersByTimeAsync(0);
        expect(fetcher).toHaveBeenCalledTimes(2);
    });

    it("follows an interval function (slower while a socket is connected)", async () => {
        const fetcher = vi.fn().mockResolvedValue(1);
        let connected = true;
        make(fetcher, () => (connected ? 180000 : 45000)).subscribe(() => {});
        await vi.advanceTimersByTimeAsync(0);
        await vi.advanceTimersByTimeAsync(100000);
        expect(fetcher).toHaveBeenCalledTimes(1);
        connected = false;
    });

    it("stops the timer and forgets the value after the last unsubscribe", async () => {
        const fetcher = vi.fn().mockResolvedValue(9);
        const unsubscribe = make(fetcher).subscribe(() => {});
        await vi.advanceTimersByTimeAsync(0);
        unsubscribe();
        await vi.advanceTimersByTimeAsync(5 * 45000);
        expect(fetcher).toHaveBeenCalledTimes(1);
        // A new poller for the same key must not hand out the old value.
        const next = vi.fn();
        make(fetcher).subscribe(next);
        expect(next).not.toHaveBeenCalledWith(9);
    });

    it("swallows a failed request and keeps polling", async () => {
        const fetcher = vi.fn().mockRejectedValueOnce(new Error("net")).mockResolvedValueOnce(2);
        const onValue = vi.fn();
        make(fetcher).subscribe(onValue);
        await vi.advanceTimersByTimeAsync(0);
        expect(onValue).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(45000);
        expect(onValue).toHaveBeenCalledWith(2);
    });

    it("setValue() updates every subscriber at once", async () => {
        const fetcher = vi.fn().mockResolvedValue(4);
        const poller = make(fetcher);
        const a = vi.fn();
        poller.subscribe(a);
        await vi.advanceTimersByTimeAsync(0);
        poller.setValue(0);
        expect(a).toHaveBeenLastCalledWith(0);
    });
});
