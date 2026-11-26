import { describe, expect, test } from 'bun:test';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateProviderDto, UpdateProviderDto } from './api-registry.dto';

describe('provider docs URL', () => {
  test('treats a blank URL as clearing the docs link', async () => {
    const dto = plainToInstance(UpdateProviderDto, { docsUrl: '   ' });
    expect(await validate(dto)).toEqual([]);
    expect(dto.docsUrl).toBeNull();
  });

  test('accepts a real URL', async () => {
    const dto = plainToInstance(CreateProviderDto, {
      name: 'Acme Bank',
      docsUrl: 'https://docs.acme.example/api',
    });
    expect(await validate(dto)).toEqual([]);
  });

  test('rejects a non-URL', async () => {
    const dto = plainToInstance(CreateProviderDto, {
      name: 'Acme Bank',
      docsUrl: 'not a url',
    });
    const errors = await validate(dto);
    expect(errors.some((error) => error.property === 'docsUrl')).toBe(true);
  });
});
