declare global {
  namespace App {
    interface Locals {
      user?: { id: string; email: string; name: string }
      sessionId?: string
    }
  }
}

export {}
