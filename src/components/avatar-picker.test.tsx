// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it } from "vitest";
import { type AvatarChoice, AvatarPicker } from "@/components/avatar-picker";

afterEach(cleanup);

function Picker({ image, initial }: { image?: string; initial: AvatarChoice }) {
	const [choice, setChoice] = useState(initial);
	return (
		<AvatarPicker
			name="Maria Solé"
			seed="user:4"
			googleImage={image}
			value={choice}
			disabled={false}
			onChange={setChoice}
		/>
	);
}

it("switches directly between the photo, a color and automatic initials", () => {
	render(<Picker image="/photo.jpg" initial="google" />);
	expect(screen.getByRole("radio", { checked: true })).toBe(
		screen.getByRole("radio", { name: "Google" }),
	);
	for (const name of ["Blau", "Automàtic", "Google"]) {
		const radio = screen.getByRole("radio", { name });
		fireEvent.click(radio);
		expect(screen.getByRole("radio", { checked: true })).toBe(radio);
	}
});

it("keeps a saved color selected when a Google photo is available", () => {
	render(<Picker image="/photo.jpg" initial="teal" />);
	expect(
		screen.getByRole("radio", { checked: true, name: "Turquesa" }),
	).toBeTruthy();
});

it("shows the initial and omits the photo option without a Google image", () => {
	render(<Picker initial={null} />);
	expect(screen.queryByRole("radio", { name: "Google" })).toBeNull();
	expect(screen.getByText("M")).toBeTruthy();
	expect(
		screen.getByRole("radio", { checked: true, name: "Automàtic" }),
	).toBeTruthy();
});
