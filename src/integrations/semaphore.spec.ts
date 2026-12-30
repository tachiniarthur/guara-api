import { Semaphore } from "./semaphore";

describe("Semaphore", () => {
  it("nunca passa do limite e atende na ordem de chegada", async () => {
    const semaphore = new Semaphore(2);
    let active = 0;
    let peak = 0;
    const order: number[] = [];
    const task = (id: number) =>
      semaphore.run(async () => {
        active += 1;
        peak = Math.max(peak, active);
        await new Promise((resolve) => setTimeout(resolve, 5));
        order.push(id);
        active -= 1;
        return id;
      });

    await expect(Promise.all([1, 2, 3, 4, 5].map(task))).resolves.toEqual([1, 2, 3, 4, 5]);
    expect(peak).toBe(2);
    expect(order).toEqual([1, 2, 3, 4, 5]);
  });

  it("libera a vaga quando a tarefa falha", async () => {
    const semaphore = new Semaphore(1);
    await expect(semaphore.run(() => Promise.reject(new Error("x")))).rejects.toThrow("x");
    await expect(semaphore.run(() => Promise.resolve("ok"))).resolves.toBe("ok");
  });
});
