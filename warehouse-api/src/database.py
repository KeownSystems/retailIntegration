import os

import psycopg


def get_database_uri() -> str:
    database_uri = os.getenv("WAREHOUSE_DATABASE_URI")

    if not database_uri:
        raise RuntimeError(
            "WAREHOUSE_DATABASE_URI is not configured."
        )

    return database_uri


async def is_database_healthy() -> bool:
    database_uri = get_database_uri()

    try:
        async with await psycopg.AsyncConnection.connect(
            database_uri,
            connect_timeout=3,
        ) as connection:

            async with connection.cursor() as cursor:
                await cursor.execute("SELECT 1;")
                result = await cursor.fetchone()

                return result == (1,)

    except psycopg.Error:
        return False