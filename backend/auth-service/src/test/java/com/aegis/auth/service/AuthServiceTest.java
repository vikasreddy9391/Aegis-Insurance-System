package com.aegis.auth.service;

import com.aegis.auth.dto.AuthResponse;
import com.aegis.auth.dto.LoginRequest;
import com.aegis.auth.dto.RegisterRequest;
import com.aegis.auth.entity.User;
import com.aegis.auth.enums.Role;
import com.aegis.auth.exception.InvalidCredentialsException;
import com.aegis.auth.exception.UserAlreadyExistsException;
import com.aegis.auth.repository.UserRepository;
import com.aegis.auth.security.JwtUtils;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {

    @Mock private UserRepository userRepository;
    @Mock private PasswordEncoder passwordEncoder;
    @Mock private JwtUtils jwtUtils;
    @InjectMocks private AuthService authService;

    @Test
    void registerTrimsAndNormalizesUserDataAndDefaultsToCustomer() {
        RegisterRequest request = new RegisterRequest(" member1 ", " Jane Doe ",
                " JANE@EXAMPLE.COM ", "secret1", null, "555-0100");
        when(userRepository.save(any(User.class))).thenAnswer(invocation -> {
            User user = invocation.getArgument(0);
            user.setId(7L);
            return user;
        });
        when(passwordEncoder.encode("secret1")).thenReturn("encoded-secret");
        when(jwtUtils.generateToken(any(User.class))).thenReturn("jwt-token");
        when(jwtUtils.getJwtExpirationMs()).thenReturn(86_400_000L);

        AuthResponse response = authService.register(request);

        ArgumentCaptor<User> userCaptor = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(userCaptor.capture());
        User saved = userCaptor.getValue();
        assertEquals("member1", saved.getLoginId());
        assertEquals("Jane Doe", saved.getName());
        assertEquals("jane@example.com", saved.getEmail());
        assertEquals("encoded-secret", saved.getPassword());
        assertEquals(Role.CUSTOMER, saved.getRole());
        assertEquals("Bearer", response.getTokenType());
        assertEquals("jwt-token", response.getToken());
        assertEquals(7L, response.getId());
    }

    @Test
    void registerRejectsDuplicateLoginIdBeforeSaving() {
        RegisterRequest request = new RegisterRequest("member1", "Jane Doe",
                "jane@example.com", "secret1", null, null);
        when(userRepository.existsByLoginId("member1")).thenReturn(true);

        assertThrows(UserAlreadyExistsException.class, () -> authService.register(request));
        verify(userRepository, never()).save(any());
    }

    @Test
    void loginAcceptsEmailAndChecksPassword() {
        User user = User.builder().id(7L).loginId("member1").name("Jane Doe")
                .email("jane@example.com").password("encoded-secret").role(Role.CUSTOMER)
                .enabled(true).build();
        when(userRepository.findByLoginIdOrEmail("jane@example.com", "jane@example.com"))
                .thenReturn(Optional.of(user));
        when(passwordEncoder.matches("secret1", "encoded-secret")).thenReturn(true);
        when(jwtUtils.generateToken(user)).thenReturn("jwt-token");
        when(jwtUtils.getJwtExpirationMs()).thenReturn(86_400_000L);

        AuthResponse response = authService.login(new LoginRequest(" jane@example.com ", "secret1"));

        assertEquals("member1", response.getLoginId());
        assertEquals("jwt-token", response.getToken());
        verify(passwordEncoder).matches("secret1", "encoded-secret");
    }

    @Test
    void loginRejectsDisabledAccountWithoutCheckingPassword() {
        User user = User.builder().loginId("member1").password("encoded-secret")
                .enabled(false).build();
        when(userRepository.findByLoginIdOrEmail("member1", "member1")).thenReturn(Optional.of(user));

        assertThrows(InvalidCredentialsException.class,
                () -> authService.login(new LoginRequest("member1", "secret1")));
        verifyNoInteractions(passwordEncoder, jwtUtils);
    }
}
