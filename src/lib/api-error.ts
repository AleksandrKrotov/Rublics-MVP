/** Ошибка, которую обвязка API игрока (`playerHandler`) отдаёт клиенту как JSON с этим кодом и статусом. */
export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 409,
  ) {
    super(message);
  }
}
