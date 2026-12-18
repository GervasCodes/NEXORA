import { describe, it, expect, beforeEach } from "vitest";
import { startUpload, updateUpload, finishUpload, getUploads, subscribeUploads, labelFromFormData, _resetUploads } from "../../src/utils/uploadTracker";

beforeEach(() => _resetUploads());

describe("uploadTracker", () => {
    it("tracks start, progress (clamped) and finish", () => {
        const id = startUpload("a.jpg");
        expect(getUploads()).toEqual([{ id, label: "a.jpg", progress: 0, inline: false }]);
        updateUpload(id, 41.6);
        expect(getUploads()[0].progress).toBe(42);
        updateUpload(id, 250);
        expect(getUploads()[0].progress).toBe(100);
        finishUpload(id);
        expect(getUploads()).toHaveLength(0);
    });

    it("notifies subscribers and gives a new snapshot on change", () => {
        let calls = 0;
        const off = subscribeUploads(() => { calls += 1; });
        const before = getUploads();
        const id = startUpload("x");
        expect(getUploads()).not.toBe(before);
        finishUpload(id);
        off();
        startUpload("y");
        expect(calls).toBe(2);
    });

    it("labels a form by its file name(s)", () => {
        const one = new FormData();
        one.append("photo", new File(["a"], "me.png"));
        one.append("name", "x");
        expect(labelFromFormData(one)).toBe("me.png");
        const two = new FormData();
        two.append("f", new File(["a"], "a.png"));
        two.append("f", new File(["b"], "b.png"));
        expect(labelFromFormData(two)).toBe("2 files");
    });
});
