import { Fragment } from 'react'

export default function RouteName({ route }: { route: string }) {
  const parts = route.split('/')
  return (
    <>
      {parts.map((part, i) => (
        <Fragment key={i}>
          {i > 0 && (
            <>
              <wbr />/
            </>
          )}
          {part}
        </Fragment>
      ))}
    </>
  )
}
