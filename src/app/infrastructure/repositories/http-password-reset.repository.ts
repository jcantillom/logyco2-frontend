import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { PasswordResetCheck } from '../../domain/models/password-reset';
import { PasswordResetRepository } from '../../domain/repositories/password-reset.repositories';
import { ApiClient } from '../http/api-client';

interface PasswordResetCheckDto { valid: boolean; email_hint: string }

@Injectable()
export class HttpPasswordResetRepository extends PasswordResetRepository {
  private readonly api = inject(ApiClient);

  request(email: string): Observable<void> {
    return this.api.post<{ accepted: boolean }>('/auth/password-reset/request', { email }).pipe(map(() => undefined));
  }

  validate(code: string): Observable<PasswordResetCheck> {
    return this.api.post<PasswordResetCheckDto>('/auth/password-reset/validate', { code }).pipe(map((dto) => ({ emailHint: dto.email_hint })));
  }

  confirm(code: string, newPassword: string): Observable<void> {
    return this.api.postNoContent('/auth/password-reset/confirm', { code, new_password: newPassword });
  }
}
