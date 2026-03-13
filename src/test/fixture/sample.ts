/**
 * Test fixture file for LSP integration tests.
 * This file has known symbols/structure so tests can assert against it.
 */

export interface Animal {
  name: string;
  speak(): string;
}

export class Dog implements Animal {
  constructor(public name: string) {}

  speak(): string {
    return `${this.name} says woof!`;
  }
}

export class Cat implements Animal {
  constructor(public name: string) {}

  speak(): string {
    return `${this.name} says meow!`;
  }
}

export function createAnimal(kind: "dog" | "cat", name: string): Animal {
  if (kind === "dog") {
    return new Dog(name);
  }
  return new Cat(name);
}

/** Uses createAnimal to make a dog */
export function makeDog(name: string): Animal {
  return createAnimal("dog", name);
}

/** Uses createAnimal to make a cat */
export function makeCat(name: string): Animal {
  return createAnimal("cat", name);
}
