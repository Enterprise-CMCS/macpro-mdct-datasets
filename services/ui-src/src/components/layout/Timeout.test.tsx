import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { fetchAuthSession } from "aws-amplify/auth";
import { apiLib, getExpiration, initAuthManager, UserContext } from "utils";
import { IDLE_WINDOW, PROMPT_AT } from "../../constants";
import { Timeout } from "./Timeout";

const storageKey = "mdctdatasets_session_exp";
const token = { payload: {}, toString: () => "token" };
const session = { tokens: { idToken: token, accessToken: token } };

describe("<Timeout />", () => {
  const logout = vi.fn(async () => {});
  const mount = () =>
    render(
      <MemoryRouter>
        <UserContext.Provider
          value={{
            logout,
            loginWithIDM: vi.fn(),
            updateTimeout: vi.fn(),
            getExpiration,
          }}
        >
          <Timeout />
        </UserContext.Provider>
      </MemoryRouter>
    );
  const advance = (milliseconds: number) =>
    act(() => vi.advanceTimersByTime(milliseconds));

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    vi.clearAllMocks();
    localStorage.setItem(
      storageKey,
      new Date(Date.now() + IDLE_WINDOW).toISOString()
    );
    vi.mocked(fetchAuthSession).mockResolvedValue(session);
    initAuthManager();
  });

  afterEach(() => {
    cleanup();
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  test("API activity postpones the prompt and logout beyond the original deadline", async () => {
    mount();
    for (let request = 0; request < 3; request++) {
      advance(PROMPT_AT / 2);
      await act(async () => {
        await apiLib.put("/datasets", {});
      });
      advance(500);
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(logout).not.toHaveBeenCalled();
    }
    advance(PROMPT_AT - 500);
    expect(screen.getByRole("dialog")).toHaveTextContent("Session timeout");
    advance(IDLE_WINDOW - PROMPT_AT);
    expect(logout).toHaveBeenCalledTimes(1);
  });

  test.each(["button", "escape"])(
    "%s closes the prompt immediately and refreshes the deadline in the background",
    async (action) => {
      let resolveRefresh!: (value: typeof session) => void;
      vi.mocked(fetchAuthSession).mockReturnValueOnce(
        new Promise<typeof session>((resolve) => {
          resolveRefresh = resolve;
        })
      );
      mount();
      advance(PROMPT_AT);
      const expiration = getExpiration();
      await act(async () => {
        if (action === "button") {
          fireEvent.click(
            screen.getByRole("button", { name: "Stay logged in" })
          );
        } else {
          fireEvent.keyDown(screen.getByRole("dialog"), {
            key: "Escape",
            code: "Escape",
          });
        }
      });
      advance(1000);
      const dialog = screen.queryByRole("dialog");
      if (dialog) expect(dialog).not.toBeVisible();
      expect(getExpiration()).toBe(expiration);
      await act(async () => {
        resolveRefresh(session);
      });
      expect(new Date(getExpiration()).getTime()).toBeGreaterThan(
        new Date(expiration).getTime()
      );
      advance(500);
      const refreshedDialog = screen.queryByRole("dialog");
      if (refreshedDialog) expect(refreshedDialog).not.toBeVisible();
    }
  );

  test("a failed refresh reopens the prompt with an error and does not extend the deadline", async () => {
    const logError = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(fetchAuthSession).mockRejectedValueOnce(new Error("Offline"));
    mount();
    advance(PROMPT_AT);
    const expiration = getExpiration();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Stay logged in" }));
    });
    expect(
      screen.getByText("Error refreshing credentials. Please try again.")
    ).toBeInTheDocument();
    expect(logError).toHaveBeenCalled();
    expect(getExpiration()).toBe(expiration);
    advance(IDLE_WINDOW - PROMPT_AT);
    expect(logout).toHaveBeenCalledTimes(1);
  });

  test("returning to an expired tab logs out only once", () => {
    mount();
    vi.setSystemTime(Date.now() + IDLE_WINDOW + 1000);
    fireEvent.focus(window);
    fireEvent(document, new Event("visibilitychange"));
    expect(logout).toHaveBeenCalledTimes(1);
  });

  test("unmounting after manual logout prevents the old session affecting a new login", () => {
    const oldSession = mount();
    advance(PROMPT_AT);
    fireEvent.click(screen.getByRole("button", { name: "Log out" }));
    oldSession.unmount();
    advance(1000);
    localStorage.setItem(
      storageKey,
      new Date(Date.now() + IDLE_WINDOW).toISOString()
    );
    mount();
    advance(IDLE_WINDOW - PROMPT_AT - 1000);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(logout).toHaveBeenCalledTimes(1);
  });
});
