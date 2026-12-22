import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Badge, Button, Modal, StatusPill, Switch } from "./ui";

describe("UI primitives", () => {
  it("renders badges and status pills", () => {
    render(
      <>
        <Badge tone="success">Ready</Badge>
        <StatusPill status="error" label="Broken" />
      </>,
    );
    expect(screen.getByText("Ready")).toBeInTheDocument();
    expect(screen.getByText("Broken")).toBeInTheDocument();
  });

  it("toggles the accessible switch", () => {
    const onChange = vi.fn();
    render(<Switch checked={false} onChange={onChange} label="Enable plugin" />);
    const toggle = screen.getByRole("switch", { name: "Enable plugin" });
    expect(toggle).toHaveAttribute("aria-checked", "false");
    fireEvent.click(toggle);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("disables a loading button", () => {
    render(<Button loading>Saving</Button>);
    expect(screen.getByRole("button")).toBeDisabled();
  });

  it("closes a modal with Escape", () => {
    const onClose = vi.fn();
    render(
      <Modal open onClose={onClose} title="Confirm">
        Content
      </Modal>,
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });
});
