<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Isa\Shared\Infrastructure\Auth\Role;
use Tests\TestCase;

/** Comando para crear la primera empresa y su administrador en producción. */
final class CreateCompanyCommandTest extends TestCase
{
    use RefreshDatabase;

    public function test_creates_company_with_its_admin_who_can_log_in(): void
    {
        $this->artisan('isa:crear-empresa', [
            'nombre' => 'Mi Empresa', '--nit' => '900111222-3',
            '--admin-nombre' => 'Ana Real', '--admin-email' => 'ana@miempresa.com', '--clave' => 'Clave12345',
        ])->assertSuccessful();

        $admin = User::query()->withoutGlobalScopes()->where('email', 'ana@miempresa.com')->firstOrFail();
        self::assertSame(Role::CompanyAdmin, $admin->role);
        self::assertNotNull($admin->company_id);
        self::assertTrue($admin->active);

        $this->post('/login', ['email' => 'ana@miempresa.com', 'password' => 'Clave12345'])->assertRedirect();
        $this->assertAuthenticated();
    }

    public function test_rejects_weak_password_and_duplicate_email(): void
    {
        $args = ['nombre' => 'X', '--admin-nombre' => 'Ana', '--admin-email' => 'ana@miempresa.com'];

        $this->artisan('isa:crear-empresa', $args + ['--clave' => 'corta'])->assertFailed();
        $this->artisan('isa:crear-empresa', $args + ['--clave' => 'Clave12345'])->assertSuccessful();
        $this->artisan('isa:crear-empresa', $args + ['--clave' => 'Clave12345'])->assertFailed();
    }
}
