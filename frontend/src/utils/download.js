export function saveBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = filename;
    document.body.appendChild(link); link.click(); link.remove();
    URL.revokeObjectURL(url);
}

export function filenameFromResponse(res, fallbackName) {
    const match = (res.headers['content-disposition'] || '').match(/filename="?([^";]+)"?/);
    return match ? match[1] : fallbackName;
}

export function saveResponse(res, fallbackName, type) {
    saveBlob(new Blob([res.data], type ? { type } : undefined), filenameFromResponse(res, fallbackName));
}

export async function downloadBlob(request, fallbackName) {
    saveResponse(await request, fallbackName);
}
