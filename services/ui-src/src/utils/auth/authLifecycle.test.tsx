import { fetchAuthSession, signOut } from "aws-amplify/auth";
import { Hub } from "aws-amplify/utils";
import { IDLE_WINDOW, PROMPT_AT } from "../../constants";

vi.mock("aws-amplify/utils", () => ({
  Hub: { listen: vi.fn() },
}));

let initAuthManager: typeof import("./authLifecycle").initAuthManager;
let updateTimeout: typeof import("./authLifecycle").updateTimeout;
let getExpiration: typeof import("./authLifecycle").getExpiration;
let refreshCredentials: typeof import("./authLifecycle").refreshCredentials;

const storageKey = "mdctdatasets_session_exp";
const token = { payload: {}, toString: () => "token" };
const session = { tokens: { idToken: token, accessToken: token } };

describe("auth lifecycle", () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    localStorage.clear();
    vi.clearAllMocks();
    vi.mocked(Hub.listen).mockReset();
    vi.mocked(fetchAuthSession).mockResolvedValue(session);
    vi.mocked(signOut).mockResolvedValue();
    vi.resetModules();
    ({ initAuthManager, updateTimeout, getExpiration, refreshCredentials } =
      await import("./authLifecycle.js"));
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    localStorage.clear();
  });

  test("initialization signs out an expired session and registers only one listener", () => {
    localStorage.setItem(storageKey, new Date(Date.now() - 1000).toISOString());
    initAuthManager();
    initAuthManager();
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(storageKey)).toBeNull();
    expect(Hub.listen).toHaveBeenCalledTimes(1);
  });

  test("activity immediately extends the existing deadline but cannot revive an expired session", () => {
    initAuthManager();
    vi.advanceTimersByTime(1000);
    updateTimeout();
    expect(new Date(getExpiration()).getTime()).toBe(Date.now() + IDLE_WINDOW);
    const expiration = getExpiration();
    vi.advanceTimersByTime(IDLE_WINDOW);
    updateTimeout();
    expect(getExpiration()).toBe(expiration);
  });

  test("successful credential refresh extends the deadline", async () => {
    initAuthManager();
    const expiration = getExpiration();
    vi.advanceTimersByTime(PROMPT_AT);
    await refreshCredentials();
    expect(fetchAuthSession).toHaveBeenCalledWith({ forceRefresh: true });
    expect(new Date(getExpiration()).getTime()).toBe(Date.now() + IDLE_WINDOW);
    expect(getExpiration()).not.toBe(expiration);
  });

  test("failed, tokenless, or late refreshes do not extend the deadline", async () => {
    initAuthManager();
    const expiration = getExpiration();
    vi.advanceTimersByTime(PROMPT_AT);
    vi.mocked(fetchAuthSession).mockRejectedValueOnce(new Error("Offline"));
    await expect(refreshCredentials()).rejects.toThrow("Offline");
    vi.mocked(fetchAuthSession).mockResolvedValueOnce({});
    await expect(refreshCredentials()).rejects.toThrow("Missing tokens");
    vi.mocked(fetchAuthSession).mockImplementationOnce(async () => {
      vi.advanceTimersByTime(IDLE_WINDOW - PROMPT_AT);
      return session;
    });
    await expect(refreshCredentials()).rejects.toThrow("Session has expired");
    expect(getExpiration()).toBe(expiration);
  });

  test("sign-out clears the deadline and sign-in creates a new one", () => {
    initAuthManager();
    const listener = vi.mocked(Hub.listen).mock.calls[0][1];
    listener({
      channel: "auth",
      source: "Auth",
      payload: { event: "signedOut" },
      patternInfo: [],
    });
    expect(getExpiration()).toBe("");
    updateTimeout();
    expect(getExpiration()).toBe("");
    listener({
      channel: "auth",
      source: "Auth",
      payload: { event: "signedIn" },
      patternInfo: [],
    });
    expect(new Date(getExpiration()).getTime()).toBe(Date.now() + IDLE_WINDOW);
  });
});
