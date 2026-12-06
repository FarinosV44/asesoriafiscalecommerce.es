import { expect, type Locator } from "@playwright/test";

/**
 * Ayudantes para el selector premium (src/components/app/ui/premium-select.tsx). Ya no hay `<select>` nativo, así que
 * `selectOption` no sirve: se abre el combobox, se elige la opción de la lista y se comprueba que el valor que lleva el
 * botón (`data-value`, el mismo que viaja en el campo oculto o llega al estado del formulario) es el pedido.
 *
 * `target` puede ser cualquier localizador que alcance el botón: `getByLabel(...)` también encuentra la lista abierta (se
 * etiqueta con la misma etiqueta), así que aquí se estrecha siempre al elemento con rol `combobox`.
 */
const combobox = (target: Locator) => target.and(target.page().getByRole("combobox")).and(target.page().locator("button"));

/** Abre el selector y devuelve su lista de opciones. */
export async function openSelect(target: Locator): Promise<Locator> {
  const trigger = combobox(target);
  await trigger.click();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  const id = await trigger.getAttribute("aria-controls");
  expect(id, "el combobox abierto apunta a su lista").toBeTruthy();
  return trigger.page().locator(`[id="${id}"]`);
}

/** Elige una opción por su valor (`"FR"`, `""` para «todos») o, con `{ label }`, por su texto visible exacto. */
export async function pickOption(target: Locator, choice: string | { label: string }): Promise<void> {
  const trigger = combobox(target);
  const list = await openSelect(target);
  const option = typeof choice === "string" ? list.locator(`[role="option"][data-value="${choice}"]`) : list.getByRole("option", { name: choice.label, exact: true });
  await expect(option).toHaveCount(1);
  const value = await option.getAttribute("data-value");
  await option.click();
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect(trigger).toHaveAttribute("data-value", value ?? "");
}

/**
 * Con el menú ya abierto: cabe entero en la ventana (ni recortado ni fuera de ella), no ensancha la página y trae la opción
 * elegida a la vista. Devuelve la caja del menú para que quien llama la compare con su selector.
 */
export async function expectMenuFits(target: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  const page = target.page();
  const list = page.locator(`[id="${await combobox(target).getAttribute("aria-controls")}"]`);
  const menu = list.locator("xpath=ancestor::div[contains(@class,'app-menu')][1]");
  await expect(menu).toBeVisible();
  const box = (await menu.boundingBox())!;
  const view = page.viewportSize()!;
  expect(box.x, "menú: borde izquierdo dentro de la ventana").toBeGreaterThanOrEqual(0);
  expect(box.x + box.width, "menú: borde derecho dentro de la ventana").toBeLessThanOrEqual(view.width);
  expect(box.y, "menú: borde superior dentro de la ventana").toBeGreaterThanOrEqual(0);
  expect(box.y + box.height, "menú: borde inferior dentro de la ventana").toBeLessThanOrEqual(view.height);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "la página no desborda en horizontal con el menú abierto").toBe(true);
  // Ninguna opción queda con texto cortado por el borde del menú (el texto parte línea, no se desborda).
  expect(await list.evaluate((el) => el.scrollWidth <= el.clientWidth), "la lista no desborda en horizontal").toBe(true);
  return box;
}

/** Comprueba el valor elegido (el equivalente de `toHaveValue` en un `<select>`). */
export async function expectSelected(target: Locator, value: string): Promise<void> {
  await expect(combobox(target)).toHaveAttribute("data-value", value);
}
