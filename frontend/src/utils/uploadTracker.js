// Tiny store of the uploads that are in flight right now. The axios client
// (api/client.js) registers every file upload here automatically, and
// <UploadProgressHost /> renders one percentage spinner per entry - so every
// upload in the app shows progress without each page wiring it up itself.
let uploads = [];
let nextId = 1;
const listeners = new Set();

const emit = () => {
    uploads = [...uploads]; // new array identity for useSyncExternalStore
    listeners.forEach((l) => l());
};

export function startUpload(label = "", { inline = false } = {}) {
    const id = nextId++;
    uploads.push({ id, label, progress: 0, inline });
    emit();
    return id;
}

export function updateUpload(id, progress) {
    const item = uploads.find((u) => u.id === id);
    if (!item) return;
    const next = Math.max(0, Math.min(100, Math.round(progress)));
    if (next === item.progress) return;
    item.progress = next;
    emit();
}

export function finishUpload(id) {
    const before = uploads.length;
    uploads = uploads.filter((u) => u.id !== id);
    if (uploads.length !== before) emit();
}

export const subscribeUploads = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
};
export const getUploads = () => uploads;

// Best-effort short name for the label ("photo.jpg", or "3 files").
export function labelFromFormData(data) {
    try {
        const names = [];
        data.forEach((value) => {
            if (value && typeof value === "object" && typeof value.size === "number") names.push(value.name || "");
        });
        if (names.length === 0) return "";
        return names.length === 1 ? names[0] : `${names.length} files`;
    } catch {
        return "";
    }
}

// For tests.
export const _resetUploads = () => {
    uploads = [];
    emit();
};
