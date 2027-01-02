/** Delivery only receives an append capability. Reporting belongs in Studio. */
export interface EventSink<Event> {
  append(event: Event): Promise<void>
}
