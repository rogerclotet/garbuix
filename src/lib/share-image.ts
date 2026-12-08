export function canvasToPng(canvas: HTMLCanvasElement): Promise<Blob> {
	return new Promise((resolve, reject) => {
		canvas.toBlob((blob) => {
			if (blob) resolve(blob);
			else reject(new Error("Failed to create image"));
		}, "image/png");
	});
}

export async function shareCanvasImage({
	canvas,
	filename,
	text,
}: {
	canvas: HTMLCanvasElement;
	filename: string;
	text: string;
}): Promise<"shared" | "copied" | "downloaded"> {
	const blob = canvasToPng(canvas);

	if (
		typeof navigator.share === "function" &&
		typeof navigator.canShare === "function"
	) {
		const file = new File([await blob], filename, { type: "image/png" });
		const shareData = { text, files: [file] };
		try {
			if (navigator.canShare(shareData)) {
				await navigator.share(shareData);
				return "shared";
			}
		} catch (error) {
			if (error instanceof DOMException && error.name === "AbortError") {
				return "shared";
			}
		}
	}

	try {
		// Pass the encoding promise so writing can start in the click handler.
		await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
		return "copied";
	} catch {
		const url = URL.createObjectURL(await blob);
		const a = document.createElement("a");
		a.href = url;
		a.download = filename;
		a.click();
		URL.revokeObjectURL(url);
		return "downloaded";
	}
}
