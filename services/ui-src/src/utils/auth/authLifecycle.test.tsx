import { Hub } from "aws-amplify/utils";
import { fetchAuthSession } from "aws-amplify/auth";
import { sub } from "date-fns";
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

describe("utils/auth", () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    localStorage.clear();
    vi.clearAllMocks();
    vi.mocked(Hub.listen).mockReset();
    vi.mocked(fetchAuthSession).mockResolvedValue(session);
    vi.resetModules();
    ({ initAuthManager, updateTimeout, getExpiration, refreshCredentials } =
      await import("./authLifecycle.js"));
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    localStorage.clear();
  });

  describe("Test AuthManager Init", () => {
    test("Initializing when past expiration will require a new login", async () => {
      const expired = sub(Date.now(), { days: 5 }).toDateString();
      localStorage.setItem(storageKey, expired);

      initAuthManager();
      initAuthManager();
      expect(Hub.listen).toHaveBeenCalledTimes(1);
      expect(localStorage.getItem(storageKey)).toBeNull();
    });
  });

  describe("Test AuthManager", () => {
    beforeEach(() => {
      initAuthManager();
    });

    test("updateTimeout", () => {
      vi.advanceTimersByTime(1000);
      const currentTime = Date.now();
      updateTimeout();

      const savedTime = localStorage.getItem(storageKey);
      expect(new Date(savedTime!).valueOf()).toBe(currentTime + IDLE_WINDOW);
    });

    test("getExpiration and refreshCredentials", async () => {
      const initialExpiration = getExpiration();
      vi.advanceTimersByTime(PROMPT_AT);
      await refreshCredentials();

      const storedExpiration = getExpiration();
      expect(storedExpiration).not.toEqual(initialExpiration);
      expect(new Date(storedExpiration).valueOf()).toBe(
        Date.now() + IDLE_WINDOW
      );
      expect(fetchAuthSession).toHaveBeenCalledWith({ forceRefresh: true });
    });

    test("getExpiration returns an empty string if nothing is set", () => {
      localStorage.removeItem(storageKey);

      const storedExpiration = getExpiration();
      expect(storedExpiration).toEqual("");
    });

    test("failed and tokenless refreshes do not extend expiration", async () => {
      const expiration = getExpiration();
      vi.advanceTimersByTime(PROMPT_AT);
      vi.mocked(fetchAuthSession).mockRejectedValueOnce(new Error("Offline"));
      await expect(refreshCredentials()).rejects.toThrow("Offline");
      vi.mocked(fetchAuthSession).mockResolvedValueOnce({});
      await expect(refreshCredentials()).rejects.toThrow("Missing tokens");
      expect(getExpiration()).toBe(expiration);
    });

    test("expired sessions cannot be revived by activity or a late refresh", async () => {
      const expiration = getExpiration();
      vi.mocked(fetchAuthSession).mockImplementationOnce(async () => {
        vi.advanceTimersByTime(IDLE_WINDOW);
        return session;
      });
      await expect(refreshCredentials()).rejects.toThrow("expired");
      updateTimeout();
      expect(getExpiration()).toBe(expiration);
    });
  });

  describe("Test AuthManager Hub Integration", () => {
    const spy = vi.spyOn(localStorage.__proto__, "setItem");

    afterEach(() => {
      spy.mockClear();
    });

    test("Listens for auth events", () => {
      vi.mocked(Hub.listen).mockImplementation((channel, callback) => {
        callback({
          channel,
          source: "Auth",
          payload: { event: "signedIn" },
          patternInfo: [],
        });
        return () => {};
      });
      initAuthManager();
      expect(localStorage.setItem).toHaveBeenCalled();
    });

    test("Ignore unrelated auth events", () => {
      const expiration = new Date(Date.now() + IDLE_WINDOW / 2).toISOString();
      localStorage.setItem(storageKey, expiration);
      spy.mockClear();
      vi.mocked(Hub.listen).mockImplementation((channel, callback) => {
        callback({
          channel,
          source: "Auth",
          payload: { event: "nonExistentEvent" },
          patternInfo: [],
        });
        return () => {};
      });
      initAuthManager();
      expect(localStorage.setItem).not.toHaveBeenCalled();
      expect(getExpiration()).toBe(expiration);
    });
  });
});
