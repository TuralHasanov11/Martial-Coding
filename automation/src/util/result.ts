import { match, P } from 'ts-pattern';


enum ResultType {
  OK = 'ok',
  ERROR = 'error',
}

export type Result<T> =
  | { type: ResultType.OK; data: T }
  | { type: ResultType.ERROR; error: Error };


export function isOk<T>(result: Result<T>) {
  return match(result).with({ type: ResultType.OK }, () => true)
}

export function isError<T>(result: Result<T>) {
  return match(result).with({ type: ResultType.ERROR }, () => true)
}