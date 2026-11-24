import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSession } from "../../lib/session";
import { fetchTree } from "../workspace/api";
import { HomePage } from "./home-page";

vi.mock("../../lib/session", () => ({ useSession: vi.fn() }));
vi.mock("../workspace/api", () => ({ fetchTree: vi.fn() }));
vi.mock("./page", () => ({ LandingPage: () => <h1>Public landing page</h1> }));

function Destination() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <h1>{location.pathname}</h1>
      <button onClick={() => navigate(-1)}>Back</button>
    </>
  );
}

function renderHome() {
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={["/previous", "/"]}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="*" element={<Destination />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("home page routing", () => {
  beforeEach(() => {
    vi.mocked(fetchTree).mockReset().mockResolvedValue([]);
    vi.mocked(useSession).mockReturnValue({
      status: "ready",
      me: {
        user: { id: "user", email: "user@example.com", displayName: "User", emailVerified: true },
        workspace: null,
        provisioning: { status: "ready" },
        preferences: { theme: "system", lastPageId: "another-page" },
      },
      refresh: vi.fn(),
      signOut: vi.fn(),
    });
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("redirects to the first page, not the last visited page, and replaces history", async () => {
    vi.mocked(fetchTree).mockResolvedValue([{ id: "first-page" }, { id: "second-page" }] as Awaited<
      ReturnType<typeof fetchTree>
    >);
    renderHome();
    expect(await screen.findByRole("heading", { name: "/app/pages/first-page" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(await screen.findByRole("heading", { name: "/previous" })).toBeVisible();
  });

  it("keeps the landing page for signed-out visitors without fetching pages", () => {
    vi.mocked(useSession).mockReturnValue({ ...useSession(), status: "anonymous", me: null });
    renderHome();
    expect(screen.getByRole("heading", { name: "Public landing page" })).toBeVisible();
    expect(fetchTree).not.toHaveBeenCalled();
  });

  it("waits for the session without flashing the landing page", () => {
    vi.mocked(useSession).mockReturnValue({ ...useSession(), status: "loading", me: null });
    renderHome();
    expect(screen.getByText("Opening your workspace")).toBeInTheDocument();
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    expect(fetchTree).not.toHaveBeenCalled();
  });

  it("sends empty workspaces to the existing app home", async () => {
    renderHome();
    expect(await screen.findByRole("heading", { name: "/app" })).toBeVisible();
  });

  it("keeps email verification required", async () => {
    vi.mocked(useSession).mockReturnValue({ ...useSession(), status: "unverified" });
    renderHome();
    expect(await screen.findByRole("heading", { name: "/verify-email" })).toBeVisible();
    expect(fetchTree).not.toHaveBeenCalled();
  });

  it("uses the existing setup flow for workspaces that are not ready", async () => {
    const session = useSession();
    vi.mocked(useSession).mockReturnValue({
      ...session,
      me: { ...session.me!, provisioning: { status: "pending" } },
    });
    renderHome();
    expect(await screen.findByRole("heading", { name: "/app" })).toBeVisible();
    expect(fetchTree).not.toHaveBeenCalled();
  });

  it("offers retry when fetching the first page fails", async () => {
    vi.mocked(fetchTree)
      .mockRejectedValueOnce(new Error("Offline"))
      .mockResolvedValueOnce([{ id: "first-page" }] as Awaited<ReturnType<typeof fetchTree>>);
    renderHome();
    expect(
      await screen.findByText("Your pages could not be loaded. Please try again."),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: "/app/pages/first-page" })).toBeVisible();
  });
});
