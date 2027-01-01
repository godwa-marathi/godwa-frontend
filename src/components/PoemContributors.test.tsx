import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("next/image", () => ({ default: (p: any) => <img alt={p.alt} src={p.src} /> }));
vi.mock("@/lib/AuthContext", () => ({ useAuth: () => ({ user: null, token: null, logout: vi.fn() }) }));

class ResizeObserverStub { observe() {} unobserve() {} disconnect() {} }
(globalThis as any).ResizeObserver = (globalThis as any).ResizeObserver ?? ResizeObserverStub;

import { LanguageProvider } from "@/lib/LanguageContext";
import { translations } from "@/lib/translations";
import { MAX_FACES, PoemContributors } from "./PoemContributors";
import { UserPublic } from "@/lib/types";

const person = (id: number, name: string, extra: Partial<UserPublic> = {}): UserPublic =>
    ({ id, name, display_name: name, avatar_type: "google", ...extra }) as UserPublic;

const submitter = person(15, "Vedangi Deshpande", { avatar: "https://example.com/v.jpg" });
const anyOf = (key: "contributors_submitted" | "contributors_improved_by") =>
    new RegExp(Object.values(translations).map((d) => d[key]).join("|"));

function wrap(ui: React.ReactElement) {
    return render(<LanguageProvider>{ui}</LanguageProvider>);
}

describe("PoemContributors", () => {
    it("renders nothing when nobody contributed", () => {
        const { container } = wrap(<PoemContributors submitter={null} improvers={[]} />);
        expect(container.textContent).toBe("");
    });

    it("shows the submitter by name and improvers as named faces, in one block", () => {
        wrap(<PoemContributors submitter={submitter} improvers={[person(51, "Godwa Space"), person(52, "Asha K.")]} />);
        expect(screen.getAllByTestId("poem-contributors")).toHaveLength(1);
        const main = screen.getByTestId("contributor-submitter");
        expect(main.textContent).toContain("Vedangi Deshpande");
        expect(main.textContent).toMatch(anyOf("contributors_submitted"));
        expect(screen.getByTestId("contributor-improvers").textContent).toMatch(anyOf("contributors_improved_by"));
        // improvers are faces, named for screen readers, not printed as text
        const faces = screen.getAllByTestId("contributor-face");
        expect(faces.map((f) => f.getAttribute("aria-label"))).toEqual(["Godwa Space", "Asha K."]);
        expect(screen.getByText("GS")).toBeTruthy(); // initials when there is no photo
        expect(screen.queryByText("Godwa Space")).toBeNull();
    });

    it("shows the name on tap (phones have no hover)", async () => {
        const user = userEvent.setup();
        wrap(<PoemContributors submitter={submitter} improvers={[person(51, "Godwa Space")]} />);
        await user.click(screen.getByRole("button", { name: "Godwa Space" }));
        expect((await screen.findByRole("dialog")).textContent).toContain("Godwa Space");
    });

    it("keeps the name open when a mouse hovers and then clicks", async () => {
        const user = userEvent.setup();
        wrap(<PoemContributors submitter={submitter} improvers={[person(51, "Godwa Space")]} />);
        const face = screen.getByRole("button", { name: "Godwa Space" });
        await user.hover(face);
        expect((await screen.findByRole("dialog")).textContent).toContain("Godwa Space");
        await user.click(face);
        expect(screen.getByRole("dialog").textContent).toContain("Godwa Space");
    });

    it("caps the faces and lists everyone behind +N", async () => {
        const user = userEvent.setup();
        const many = Array.from({ length: MAX_FACES + 2 }, (_, i) => person(100 + i, `Reader ${i + 1}`));
        wrap(<PoemContributors submitter={submitter} improvers={many} />);
        expect(screen.getAllByTestId("contributor-face")).toHaveLength(MAX_FACES);
        await user.click(screen.getByTestId("contributor-more"));
        const list = within(await screen.findByRole("dialog"));
        expect(list.getAllByRole("listitem")).toHaveLength(MAX_FACES + 2);
        expect(list.getByText("Reader 7")).toBeTruthy();
    });

    it("never lists the submitter twice, and works without a submitter", () => {
        wrap(<PoemContributors submitter={null} improvers={[person(51, "Godwa Space")]} />);
        expect(screen.queryByTestId("contributor-submitter")).toBeNull();
        expect(screen.getAllByTestId("contributor-face")).toHaveLength(1);
    });

    it("drops the submitter from the improvers", () => {
        wrap(<PoemContributors submitter={submitter} improvers={[submitter]} />);
        expect(screen.queryByTestId("contributor-improvers")).toBeNull();
    });
});
