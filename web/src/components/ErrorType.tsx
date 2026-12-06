import { Fragment } from 'react'

/** The type bx-monitor gives a request that has been running too long: reported as an error, but nothing was thrown. */
const LONG_REQUEST = 'bx-monitor.LongRequest'

/** An error's type as a label; a long-running request says what it is and isn't red. */
export default function ErrorType({ type }: { type: string }) {
  if (type === LONG_REQUEST) {
    return (
      <span
        className="error-type error-type-stuck"
        title={`${LONG_REQUEST}: a request that was still running, not an exception. The stack trace is where it was at the time.`}
      >
        stuck request
      </span>
    )
  }
  // a long type breaks between its words (after a dot, before a capital), not mid-word
  const parts = (type || 'error').split(/(?<=\.)|(?<=[a-z0-9])(?=[A-Z])/)
  return (
    <span className="error-type">
      {parts.map((part, i) => (
        <Fragment key={i}>
          {i > 0 && <wbr />}
          {part}
        </Fragment>
      ))}
    </span>
  )
}
