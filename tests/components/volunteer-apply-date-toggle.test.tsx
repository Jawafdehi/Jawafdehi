import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { DateCalendarToggle } from "@/components/volunteer-apply/date-calendar-toggle";
import { LangCtx } from "@/components/volunteer-apply/shared";
import { COPY } from "@/components/volunteer-apply/copy";
import { adStringToBSString } from "@/utils/bs-calendar";
import { bsStringToADString } from "@/utils/bs-to-ad";

// Mock the lazy-loaded pickers
vi.mock("@/components/admin/BSDatePicker", () => ({
  default: ({
    value,
    onChange,
    id,
  }: {
    value: string;
    onChange: (v: { bsDate: string; adDate: string }) => void;
    id?: string;
  }) => (
    <input
      data-testid="bs-picker"
      id={id}
      value={value}
      onChange={(e) => {
        const bsDate = e.target.value;
        // Simulate the picker emitting both BS and AD dates
        const adDate = bsStringToADString(bsDate) ?? "";
        onChange({ bsDate, adDate });
      }}
    />
  ),
}));

vi.mock("@/components/admin/ADDatePicker", () => ({
  default: ({
    value,
    onChange,
    id,
  }: {
    value: string;
    onChange: (v: string) => void;
    id?: string;
  }) => (
    <input
      data-testid="ad-picker"
      id={id}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}));

const renderWithContext = (ui: React.ReactNode, lang: "en" | "ne" = "en") =>
  render(
    <LangCtx.Provider value={{ c: COPY[lang], lang }}>
      {ui}
    </LangCtx.Provider>
  );

describe("DateCalendarToggle", () => {
  describe("calendar mode toggle", () => {
    it("defaults to BS mode when defaultMode is 'bs'", async () => {
      renderWithContext(
        <DateCalendarToggle
          value=""
          onChange={() => {}}
          defaultMode="bs"
        />
      );
      await waitFor(() => {
        expect(screen.getByTestId("bs-picker")).toBeTruthy();
      });
      const bsButton = screen.getByRole("radio", { name: "B.S." });
      expect(bsButton.getAttribute("aria-checked")).toBe("true");
    });

    it("defaults to AD mode when defaultMode is 'ad'", async () => {
      renderWithContext(
        <DateCalendarToggle
          value=""
          onChange={() => {}}
          defaultMode="ad"
        />
      );
      await waitFor(() => {
        expect(screen.getByTestId("ad-picker")).toBeTruthy();
      });
      const adButton = screen.getByRole("radio", { name: "A.D." });
      expect(adButton.getAttribute("aria-checked")).toBe("true");
    });

    it("switches from BS to AD when AD toggle is clicked", async () => {
      renderWithContext(
        <DateCalendarToggle
          value=""
          onChange={() => {}}
          defaultMode="bs"
        />
      );
      await waitFor(() => {
        expect(screen.getByTestId("bs-picker")).toBeTruthy();
      });

      const adButton = screen.getByRole("radio", { name: "A.D." });
      fireEvent.click(adButton);

      await waitFor(() => {
        expect(screen.getByTestId("ad-picker")).toBeTruthy();
      });
    });

    it("switches from AD to BS when BS toggle is clicked", async () => {
      renderWithContext(
        <DateCalendarToggle
          value=""
          onChange={() => {}}
          defaultMode="ad"
        />
      );
      await waitFor(() => {
        expect(screen.getByTestId("ad-picker")).toBeTruthy();
      });

      const bsButton = screen.getByRole("radio", { name: "B.S." });
      fireEvent.click(bsButton);

      await waitFor(() => {
        expect(screen.getByTestId("bs-picker")).toBeTruthy();
      });
    });
  });

  describe("AD value storage", () => {
    it("stores AD ISO date when picking from BS calendar", async () => {
      const onChange = vi.fn();
      renderWithContext(
        <DateCalendarToggle
          value=""
          onChange={onChange}
          defaultMode="bs"
        />
      );
      await waitFor(() => {
        expect(screen.getByTestId("bs-picker")).toBeTruthy();
      });

      const picker = screen.getByTestId("bs-picker");
      // Simulate picking 2081-01-15 BS
      fireEvent.change(picker, { target: { value: "2081-01-15" } });

      // The AD equivalent of 2081-01-15 BS is 2024-04-27
      expect(onChange).toHaveBeenCalledWith("2024-04-27");
    });

    it("stores AD ISO date when picking from AD calendar", async () => {
      const onChange = vi.fn();
      renderWithContext(
        <DateCalendarToggle
          value=""
          onChange={onChange}
          defaultMode="ad"
        />
      );
      await waitFor(() => {
        expect(screen.getByTestId("ad-picker")).toBeTruthy();
      });

      const picker = screen.getByTestId("ad-picker");
      fireEvent.change(picker, { target: { value: "2024-04-27" } });

      expect(onChange).toHaveBeenCalledWith("2024-04-27");
    });

    it("displays correct BS value when AD value is set externally", async () => {
      renderWithContext(
        <DateCalendarToggle
          value="2024-04-27" // AD
          onChange={() => {}}
          defaultMode="bs"
        />
      );
      await waitFor(() => {
        expect(screen.getByTestId("bs-picker")).toBeTruthy();
      });

      const picker = screen.getByTestId("bs-picker") as HTMLInputElement;
      // 2024-04-27 AD = 2081-01-15 BS
      expect(picker.value).toBe("2081-01-15");
    });
  });

  describe("validation integration", () => {
    it("passes aria-invalid to the picker container", async () => {
      renderWithContext(
        <DateCalendarToggle
          value=""
          onChange={() => {}}
          defaultMode="bs"
          aria-invalid={true}
        />
      );
      await waitFor(() => {
        expect(screen.getByTestId("bs-picker")).toBeTruthy();
      });

      const container = screen.getByTestId("bs-picker").closest(".volunteer-bs-picker");
      expect(container?.classList.contains("volunteer-bs-picker-invalid")).toBe(true);
    });
  });

  describe("Nepali locale", () => {
    it("shows Nepali labels for calendar toggle", async () => {
      renderWithContext(
        <DateCalendarToggle
          value=""
          onChange={() => {}}
          defaultMode="bs"
        />,
        "ne"
      );
      await waitFor(() => {
        expect(screen.getByRole("radio", { name: "वि.सं." })).toBeTruthy();
        expect(screen.getByRole("radio", { name: "ई.सं." })).toBeTruthy();
      });
    });
  });

  describe("defaultMode changes", () => {
    it("updates mode when defaultMode prop changes", async () => {
      const { rerender } = renderWithContext(
        <DateCalendarToggle
          value=""
          onChange={() => {}}
          defaultMode="bs"
        />
      );
      await waitFor(() => {
        expect(screen.getByTestId("bs-picker")).toBeTruthy();
      });

      rerender(
        <LangCtx.Provider value={{ c: COPY.en, lang: "en" }}>
          <DateCalendarToggle
            value=""
            onChange={() => {}}
            defaultMode="ad"
          />
        </LangCtx.Provider>
      );

      await waitFor(() => {
        expect(screen.getByTestId("ad-picker")).toBeTruthy();
      });
    });
  });
});

describe("bs-calendar conversions", () => {
  it("converts AD to BS correctly", () => {
    // 2024-04-27 AD = 2081-01-15 BS
    expect(adStringToBSString("2024-04-27")).toBe("2081-01-15");
  });

  it("converts BS to AD correctly", () => {
    // 2081-01-15 BS = 2024-04-27 AD
    expect(bsStringToADString("2081-01-15")).toBe("2024-04-27");
  });

  it("roundtrips correctly", () => {
    const ad = "2024-04-27";
    const bs = adStringToBSString(ad);
    expect(bsStringToADString(bs!)).toBe(ad);
  });

  it("returns null for invalid BS dates", () => {
    expect(bsStringToADString("invalid")).toBeNull();
    expect(bsStringToADString("")).toBeNull();
    expect(bsStringToADString(null)).toBeNull();
  });
});
