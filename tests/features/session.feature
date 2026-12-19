@session
Feature: Logging in to the dashboard
  As a superuser of the back end
  I want the dashboard to let me in with my own account only
  So that the data stays with those who may change it

  Scenario: A superuser logs in and out
    Given I am not logged in
    When I log in with the "administrator" user
    Then I should be logged in as "administrator"
    And I should not see the login form
    When I log out
    Then I should not be logged in
    And I should see the login form

  Scenario: The session is put back for the next scenario
    Given I am a logged in user with the "administrator" user
    Then I should be logged in as "administrator"
    And the sidebar should list the collection "posts"

  @js-off
  Scenario: A wrong password is refused
    Given I am not logged in
    When I log in as "administrator@example.com" with the password "not-the-password"
    Then the login should be refused with "Invalid login credentials."
    And I should not be logged in

  @js-off
  Scenario: An account of the app's users may not log in to the dashboard
    Given I am not logged in
    When I log in with the "member" user
    Then the login should be refused with "Invalid login credentials."
    And I should not be logged in

  Scenario: A visitor of the dashboard sees the login form
    Given I am not logged in
    When I go to the dashboard
    Then I should see the login form
    And the dashboard should show the "Superuser login" page

  Scenario: A forgotten password sends a reset link
    Given I am not logged in
    When I ask for a password reset link for "administrator@example.com"
    Then a mail "Reset your" should reach "administrator@example.com"
